/**
 * Animal Bond, lane bond-live, step 2 (CONTRACT "Live intents and autopilot" item 2): the owner's own page acknowledges a
 * physical-goal intent the moment its chip's put succeeds. **Scene only**: nothing here writes anything, and nothing reaches the engine.
 *
 * - **The message.** The chip (lane bond-apps: the web chip after `POST /api/ark/intent` answers ok) calls
 *   `publishIntentAck`. It is kept in this browser's storage for `ACK_KEEP_MS` and told to any open Ark tab (a
 *   BroadcastChannel) and this tab (a window event). An Ark page listening (`listenIntentAcks`) plays each one once.
 *   Other viewers never get it: they see the animal move only through the autopilot session's live poses.
 * - **The acknowledgement** (`ackPlan` / `ackPose`): it looks up (`ACK_LOOK_S`), turns toward its goal (`ACK_TURN_S`), and
 *   starts toward it at a walk (`ACK_WALK_S`). Then it is let go where it got to, as a released steered body is: it stays
 *   and walks back to its own day, or the autopilot's live puppet takes it from there. No snap either way.
 *
 * Gated by the app switch `ark_intent_autopilot`: the page reads it only when a message arrives (`ArkIntentAckGate`).
 * With the switch off, or nothing ever published, the scene does nothing new and makes no request.
 *
 * Pure apart from the small browser adapter (`browserAckEnv`).
 */

import {isAutopilotIntent, type AutopilotIntent} from "@/ark-control/autopilot-intents";
import {decodeAppFeatureFlags, isAppFeatureOn} from "@/lib/app-feature-flags";

export type IntentAck = {animalId: string; intent: AutopilotIntent; /** Epoch ms of the put. */ at: number};

/** How long a published acknowledgement waits for an Ark page to play it (ms): coming to the Ark a little later still sees it. */
export const ACK_KEEP_MS = 10 * 60_000;
/** The app switch (app_feature_flags) that gates the acknowledgement and the autopilot. */
export const ARK_INTENT_AUTOPILOT_FLAG = "ark_intent_autopilot";
export const ACK_STORAGE_KEY = "ark.intentAck.v1";
export const ACK_CHANNEL = "ark-intent-ack";
export const ACK_EVENT = "ark:intent-ack";
/** Kept at most this many (newest). */
const ACK_KEEP_MAX = 8;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function decodeAck(raw: unknown): IntentAck | null {
    if (!raw || typeof raw !== "object") return null;
    const r = raw as Record<string, unknown>;
    if (typeof r.animalId !== "string" || !UUID.test(r.animalId) || !isAutopilotIntent(r.intent)) return null;
    if (typeof r.at !== "number" || !Number.isFinite(r.at)) return null;
    return {animalId: r.animalId, intent: r.intent, at: r.at};
}

export const ackKey = (a: IntentAck): string => `${a.animalId}:${a.intent}:${a.at}`;

/** What the messages ride on: a test passes its own. */
export type AckEnv = {
    now: () => number;
    read: () => string | null;
    write: (value: string) => void;
    post: (ack: IntentAck) => void;
    /** Subscribe to acks from other tabs and this one; answers the unsubscribe. */
    subscribe: (on: (raw: unknown) => void) => () => void;
};

function keptOf(env: AckEnv): IntentAck[] {
    let list: unknown = null;
    try {
        list = JSON.parse(env.read() ?? "[]");
    } catch {
        list = [];
    }
    const now = env.now();
    return (Array.isArray(list) ? list : []).map(decodeAck).filter((a): a is IntentAck => a !== null && now - a.at <= ACK_KEEP_MS && a.at <= now + 60_000);
}

/** The chip's call after a successful put (lane bond-apps). Writes nothing outside this browser. */
export function publishIntentAck(ack: IntentAck, env: AckEnv | null = browserAckEnv()): void {
    const clean = decodeAck(ack);
    if (!clean || !env) return;
    const kept = keptOf(env).filter((a) => ackKey(a) !== ackKey(clean));
    kept.push(clean);
    try {
        env.write(JSON.stringify(kept.slice(-ACK_KEEP_MAX)));
    } catch {
        // (Storage full or blocked: the open tabs still hear it.)
    }
    env.post(clean);
}

/**
 * An Ark page's ear: every acknowledgement not yet played, the kept ones first (published before the page opened),
 * then each new one as it is told. Each plays once per page (by `ackKey`). Answers the stop.
 */
export function listenIntentAcks(onAck: (ack: IntentAck) => void, env: AckEnv | null = browserAckEnv()): () => void {
    if (!env) return () => undefined;
    const played = new Set<string>();
    const hear = (raw: unknown) => {
        const ack = decodeAck(raw);
        if (!ack || played.has(ackKey(ack)) || env.now() - ack.at > ACK_KEEP_MS) return;
        played.add(ackKey(ack));
        onAck(ack);
    };
    for (const ack of keptOf(env)) hear(ack);
    return env.subscribe(hear);
}

/** The browser's storage, channel and window event; null outside a browser. */
export function browserAckEnv(): AckEnv | null {
    if (typeof window === "undefined") return null;
    const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(ACK_CHANNEL) : null;
    return {
        now: () => Date.now(),
        read: () => {
            try {
                return window.localStorage.getItem(ACK_STORAGE_KEY);
            } catch {
                return null;
            }
        },
        write: (value) => window.localStorage.setItem(ACK_STORAGE_KEY, value),
        post: (ack) => {
            channel?.postMessage(ack);
            window.dispatchEvent(new CustomEvent(ACK_EVENT, {detail: ack}));
        },
        subscribe: (on) => {
            const fromChannel = (e: MessageEvent) => on(e.data);
            const fromWindow = (e: Event) => on((e as CustomEvent).detail);
            channel?.addEventListener("message", fromChannel);
            window.addEventListener(ACK_EVENT, fromWindow);
            return () => {
                channel?.removeEventListener("message", fromChannel);
                channel?.close();
                window.removeEventListener(ACK_EVENT, fromWindow);
            };
        }
    };
}

// MARK: The acknowledgement's motion

export const ACK_LOOK_S = 0.7;
export const ACK_TURN_S = 1.2;
export const ACK_WALK_S = 3.6;
export const ACK_S = ACK_LOOK_S + ACK_TURN_S + ACK_WALK_S;
/** How far it lifts its head to look up (rad of body pitch). */
export const ACK_LOOK_PITCH = 0.22;

export type AckFrom = {x: number; z: number; yaw: number; /** Body length (m): its walk's pace. */ length: number};
export type AckPlan = {from: AckFrom; goalYaw: number; speed: number; walkM: number};
export type AckPose = {x: number; z: number; yaw: number; pitch: number; moving: boolean; done: boolean};

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
/** A small seeded unit from a string (FNV-1a): the same animal turns the same way on every page. */
export function seedUnit(text: string): number {
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        h ^= text.charCodeAt(i);
        h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h / 0x100000000;
}

/** Its walking pace for a body this long (m/s): about a body length a second, kept in a sane band. */
export function ackSpeed(length: number): number {
    return Math.min(1.2, Math.max(0.12, length * 0.9));
}

/**
 * Where it starts toward (the scene's own guess: the authoritative walk is the server's autopilot). With no goal known, it
 * turns a quarter round, seeded by its id, and walks a little that way: it still visibly answers.
 */
export function ackPlan(from: AckFrom, goal: {x: number; z: number} | null, id: string): AckPlan {
    const speed = ackSpeed(from.length);
    const far = goal ? Math.hypot(goal.x - from.x, goal.z - from.z) : 0;
    const goalYaw = goal && far > 0.2 ? Math.atan2(goal.x - from.x, goal.z - from.z) : wrap(from.yaw + (seedUnit(id) < 0.5 ? -1 : 1) * (Math.PI / 2));
    const walkM = Math.min(speed * ACK_WALK_S, goal && far > 0.2 ? Math.max(far - 0.5, 0) : speed * ACK_WALK_S * 0.5);
    return {from, goalYaw, speed, walkM};
}

/** Its pose t seconds into the acknowledgement. `done` from `ACK_S` on (then it is let go there). */
export function ackPose(plan: AckPlan, t: number): AckPose {
    const {from} = plan;
    const look = Math.sin(Math.PI * Math.min(Math.max(t / (ACK_LOOK_S + ACK_TURN_S * 0.5), 0), 1)) * ACK_LOOK_PITCH;
    const turnK = ease((t - ACK_LOOK_S) / ACK_TURN_S);
    const yaw = wrap(from.yaw + wrap(plan.goalYaw - from.yaw) * turnK);
    const walkT = Math.max(0, t - ACK_LOOK_S - ACK_TURN_S);
    // (It eases into its walk over the first second, and never past `walkM`.)
    const d = Math.min(plan.walkM, plan.speed * (walkT - Math.min(walkT, 1) / 2));
    const moving = walkT > 0 && d < plan.walkM - 1e-6 && t < ACK_S;
    return {x: from.x + Math.sin(plan.goalYaw) * Math.max(d, 0), z: from.z + Math.cos(plan.goalYaw) * Math.max(d, 0), yaw, pitch: look, moving, done: t >= ACK_S};
}

/**
 * The scene's goal guess for each intent: water by a ring search (`probe.water`), the rest toward its home in the
 * scene's layout (the den, its group, its nest site: all near its home disc). Null when there is no better guess.
 */
export function ackGoal(intent: AutopilotIntent, from: {x: number; z: number}, probe: {home: {x: number; z: number} | null; water: (x: number, z: number) => boolean}): {x: number; z: number} | null {
    if (intent === "go_to_water") {
        for (let r = 2; r <= 60; r += 2) {
            for (let k = 0; k < 16; k++) {
                const x = from.x + Math.sin((k * Math.PI) / 8) * r;
                const z = from.z + Math.cos((k * Math.PI) / 8) * r;
                if (probe.water(x, z)) return {x, z};
            }
        }
        return null;
    }
    const home = probe.home;
    return home && Math.hypot(home.x - from.x, home.z - from.z) > 1 ? home : null;
}

/** `ark_intent_autopilot` from the page's flags read (`/api/feature-flags`); anything but a clear yes is off. */
export function readIntentAutopilotFlag(get: typeof fetch = fetch): Promise<boolean> {
    return get("/api/feature-flags", {headers: {Accept: "application/json"}})
        .then((response) => (response.ok ? (response.json() as Promise<{flags?: unknown}>) : null))
        .then((payload) => isAppFeatureOn(decodeAppFeatureFlags(payload?.flags), ARK_INTENT_AUTOPILOT_FLAG))
        .catch(() => false);
}

/**
 * The page's gate on the app switch `ark_intent_autopilot`: read once, the first time a message arrives (so a page that
 * never hears one never asks), then kept. Each message plays only when the switch is on. A failed read is off.
 */
export function ackGate(readFlag: () => Promise<boolean>): (ack: IntentAck, play: (ack: IntentAck) => void) => void {
    let on: Promise<boolean> | null = null;
    return (ack, play) => {
        on ??= readFlag().catch(() => false);
        void on.then((yes) => {
            if (yes) play(ack);
        });
    };
}
