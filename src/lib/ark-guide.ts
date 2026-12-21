/**
 * GUIDE-MERGE (owner 2026-12-19; ~/AnimalDex-work/guide-merge/SPEC.md): ONE button, "Guide {name}", where the Ark had Steer, Steer
 * (practice), Control, Practise it and Guide it live. This is the small shared state between the Ark's page (which guides: live player
 * control or a local practice run) and its chat (which keeps talking while guiding, and tells the animal it is being guided):
 *
 * - `setArkGuide`: the page says what it guides now ({animal, name, mode live | practice | escape, own}), and how to read what it is
 *   doing; null when it stops.
 * - `arkGuidedWire(captureId)`: what the chat adds to a message of that animal's OWN card chat while it is guided
 *   (`{guided: {mode, doing}}`; the chat server's `_shared/ark-guided.ts`), else nothing.
 * - Danger: a live peril on an animal tints its button (`setArkGuideDanger`, read by `useArkGuideDanger`).
 * - Requests to the page: "start guiding this one" (the Lite focus panel, a peril card) and an order's card for the guided animal (a
 *   typed order overrides the current guiding step, then guiding resumes: `arkGuideOrderSeen`).
 *
 * Kept tiny and free of imports beyond React: the Ark's page loads it (its first JavaScript is at its budget).
 */

import {useSyncExternalStore} from "react";

export type ArkGuideMode = "live" | "practice" | "escape";
export type ArkGuideNow = {animalId: string; name: string; mode: ArkGuideMode; own: boolean};
/** A typed order of the guided animal is being acted (guiding paused): its id, and when the wait gives up (ms). */
export type ArkGuideOrderWait = {orderId: string; animalId: string; until: number};

export type ArkGuideRequest =
    | {kind: "start"; animalId: string; escape?: boolean; /** Its `step_skill` (practise its lesson inside practice), when the asker has it. */ skill?: {xp: number; hunts: boolean; hunted: boolean} | null}
    | {kind: "order"; orderId: string; animalId: string}
    | {kind: "settled"; orderId: string};

let now: ArkGuideNow | null = null;
let doing: (() => string | null) | null = null;
let waiting: ArkGuideOrderWait | null = null;
const captures = new Map<string, string>();
const dangers = new Set<string>();
const listeners = new Set<() => void>();
const asks = new Set<(request: ArkGuideRequest) => boolean>();
const seenOrders = new Set<string>();
let dangerVersion = 0;

function emit() {
    listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

const lower = (id: string) => id.toLowerCase();

/** The page's guiding now (null: none), and how to read what it is doing (the scene's status line). */
export function setArkGuide(next: ArkGuideNow | null, read: (() => string | null) | null = null): void {
    const same = now && next && now.animalId === next.animalId && now.mode === next.mode && now.name === next.name && now.own === next.own;
    doing = next ? read : null;
    if (same) return;
    now = next ? {...next, animalId: lower(next.animalId)} : null;
    emit();
}

export function arkGuideNow(): ArkGuideNow | null {
    return now;
}

export function useArkGuide(): ArkGuideNow | null {
    return useSyncExternalStore(subscribe, () => now, () => null);
}

/** An order of the guided animal is being acted (null: none). The page sets it; its bar says "Doing your order". */
export function setArkGuideWaiting(next: ArkGuideOrderWait | null): void {
    if (waiting?.orderId === next?.orderId && waiting?.until === next?.until) return;
    waiting = next;
    emit();
}

export function useArkGuideWaiting(): ArkGuideOrderWait | null {
    return useSyncExternalStore(subscribe, () => waiting, () => null);
}

/** The chat of an Ark animal's own card says which card it is (its capture), so a message knows whether its animal is guided. */
export function linkArkGuideCapture(animalId: string, captureId: string): () => void {
    const key = lower(captureId);
    captures.set(key, lower(animalId));
    return () => {
        if (captures.get(key) === lower(animalId)) captures.delete(key);
    };
}

/** The animal of a card's chat (its capture), if the Ark's page linked it. */
export function arkGuideAnimalOf(captureId: string | null | undefined): string | null {
    return captureId ? captures.get(lower(captureId)) ?? null : null;
}

/**
 * What the guided animal is doing now, in the scene's own words ("Heading to the water…"), or null (none guided, or not known).
 * Voice mode shows it live under its status while an order or a move is acted.
 */
export function arkGuideDoingLine(): string | null {
    if (!now) return null;
    try {
        const line = doing?.() ?? null;
        return typeof line === "string" && line.trim() ? line.trim().slice(0, 120) : null;
    } catch {
        return null;
    }
}

/** What a message of this card's chat carries while its animal is guided (the chat server's `guided`), else nothing. */
export function arkGuidedWire(captureId: string | null | undefined): {guided?: {mode: ArkGuideMode; doing?: string}} {
    const animal = arkGuideAnimalOf(captureId);
    if (!now || !animal || animal !== now.animalId || !now.own) return {};
    let line: string | null = null;
    try {
        line = doing?.() ?? null;
    } catch {
        line = null;
    }
    const said = typeof line === "string" ? line.split("·")[0].replace(/\s+/g, " ").trim().slice(0, 80) : "";
    return {guided: {mode: now.mode, ...(said ? {doing: said} : {})}};
}

/** A live peril on this animal (its button turns the danger colour, and guiding it is the escape). */
export function setArkGuideDanger(animalId: string, on: boolean): void {
    const id = lower(animalId);
    if (dangers.has(id) === on) return;
    if (on) dangers.add(id);
    else dangers.delete(id);
    dangerVersion += 1;
    emit();
}

export function arkGuideDanger(animalId: string | null | undefined): boolean {
    return Boolean(animalId && dangers.has(lower(animalId)));
}

export function useArkGuideDanger(animalId: string | null | undefined): boolean {
    useSyncExternalStore(subscribe, () => dangerVersion, () => 0);
    return arkGuideDanger(animalId);
}

/** The page listens for asks (one listener: the Ark's page). The listener answers true when it took the ask. */
export function onArkGuideRequest(listener: (request: ArkGuideRequest) => boolean): () => void {
    asks.add(listener);
    return () => {
        asks.delete(listener);
    };
}

/** Ask the page: true when something took it (no Ark page listening: false, and the caller does its own thing). */
export function requestArkGuide(request: ArkGuideRequest): boolean {
    let taken = false;
    asks.forEach((listener) => {
        if (listener(request)) taken = true;
    });
    return taken;
}

/** How fresh an order's card must be to pause guiding for it (an old card scrolled back into view never does). */
export const ARK_GUIDE_ORDER_FRESH_MS = 90_000;

/**
 * An order card the chat drew (each poll): a fresh, open order of the animal being guided (live, escape or practice: an order is always
 * real, so a practice run is paused too, for the person to see it acted) pauses guiding while it is acted; its
 * result (or a refusal) lets guiding resume. Anything else does nothing. Pure apart from the asks.
 */
export function arkGuideOrderSeen(card: {orderId: string; captureId: string | null; createdAt: string | null; settled: boolean; refusal: boolean}, nowMs = Date.now()): void {
    if (card.settled || card.refusal) {
        if (waiting?.orderId === card.orderId) requestArkGuide({kind: "settled", orderId: card.orderId});
        return;
    }
    if (seenOrders.has(card.orderId)) return;
    const animal = arkGuideAnimalOf(card.captureId);
    if (!now || !animal || animal !== now.animalId) return;
    const created = card.createdAt ? Date.parse(card.createdAt) : NaN;
    if (!Number.isFinite(created) || nowMs - created > ARK_GUIDE_ORDER_FRESH_MS) return;
    seenOrders.add(card.orderId);
    requestArkGuide({kind: "order", orderId: card.orderId, animalId: animal});
}

/** Tests: everything back to nothing. */
export function resetArkGuideForTests(): void {
    now = null;
    doing = null;
    waiting = null;
    captures.clear();
    dangers.clear();
    asks.clear();
    seenOrders.clear();
    emit();
}
