/**
 * What the Ark's WebAudio player (`src/ark-scene/ark-audio.ts`) should play
 * next, decided without any audio: which animals may be heard (the tier's
 * voice cap, alarms first, nearest first), which of their calls fall in the
 * coming moment (the shared `scheduledCalls`, so every viewer's animals call
 * at the same instants), and how loud and how far left or right each is for
 * this listener. Pure, so it is tested without a browser.
 *
 * Which calls are heard depends on where the camera is (the listener); when
 * each animal calls does not.
 */

import {unit} from "@/lib/ark-clock";
import type {ArkCallType, ArkContextCall} from "@/lib/ark-call-context";
import {ARK_SOUND_TIERS, audibleCalls, distanceGain, scheduledCalls, type ArkCallMood, type ArkCallVoicing, type ArkScheduledCall, type ArkSoundTier} from "@/lib/ark-sound";

export type ArkListener = {
    x: number;
    y: number;
    z: number;
    /** The camera's right, flat on the ground (unit length). */
    rightX: number;
    rightZ: number;
};

export type ArkCallSource = {
    id: string;
    x: number;
    y: number;
    z: number;
    mood: ArkCallMood;
    /** Calls a minute times its species' own pace (`speciesCallPace`). */
    pace: number;
    /** How many calls its bank holds (0: it has no voice). */
    callCount: number;
    /** Lane CALLS audibility: its voice's reach (m): full level within `ref`, cut at `max` (`voiceCarry`); else 4 m and the tier's distance. */
    ref?: number;
    max?: number;
    /** Its voice's own rate and bouts now (`ark-voice-profile.ts`); else the old rate (pace x mood). */
    voicing?: ArkCallVoicing | null;
    /** On screen (a place in the cap before one off screen). */
    visible?: boolean;
};

export type ArkPlannedCall = ArkScheduledCall & {
    gain: number;
    pan: number;
    distance: number;
    /** Lane CALLS: a context call's type (absent: a scheduled calm call). */
    type?: ArkCallType;
    /** `call` indexes the bank's grains (short real pieces of its calls), not its calls. */
    grain?: boolean;
};

/** How loud (0–1) and where (pan −1 left … 1 right) a sound at (x, y, z) is for this listener. Close by it is centred. */
export function listenerMix(listener: ArkListener, x: number, y: number, z: number, refDistance = 4, maxDistance = 60): {gain: number; pan: number; distance: number} {
    const dx = x - listener.x;
    const dy = y - listener.y;
    const dz = z - listener.z;
    const distance = Math.hypot(dx, dy, dz);
    const flat = Math.hypot(dx, dz);
    const side = flat > 1e-6 ? (dx * listener.rightX + dz * listener.rightZ) / flat : 0;
    // Within a couple of metres a sound is all round you, not hard to one side.
    const spread = Math.min(flat / (refDistance * 0.75), 1);
    return {gain: distanceGain(distance, refDistance, maxDistance), pan: Math.max(-1, Math.min(1, side * spread * 0.85)), distance};
}

/**
 * The calls to schedule between `fromMs` and `toMs` (shared ms): from the
 * animals that may be heard now (at most the tier's cap, `audibleCalls`), each
 * one's calls in that window, with its loudness and pan. Sorted by time.
 */
export function planCalls(sources: ArkCallSource[], listener: ArkListener, fromMs: number, toMs: number, tier: ArkSoundTier): ArkPlannedCall[] {
    const caps = ARK_SOUND_TIERS[tier];
    const candidates = sources
        .filter((s) => s.callCount > 0 && s.pace > 0)
        .map((s) => ({source: s, animalId: s.id, mood: s.mood, visible: s.visible, max: s.max ?? caps.callDistance, ...listenerMix(listener, s.x, s.y, s.z, s.ref ?? 4, s.max ?? caps.callDistance)}))
        .filter((c) => c.gain > 0.01);
    const heard = audibleCalls(candidates, caps.calls, caps.callDistance);
    const out: ArkPlannedCall[] = [];
    for (const c of heard) {
        if (c.mood === "alarm") continue;
        for (const call of scheduledCalls(c.source.id, c.mood, c.source.pace, c.source.callCount, fromMs, toMs, c.source.voicing)) {
            out.push({...call, gain: c.gain, pan: c.pan, distance: c.distance});
        }
    }
    return out.sort((a, b) => a.at - b.at || (a.animalId < b.animalId ? -1 : 1));
}

/**
 * An alarm call heard now (`reactive.ts` said this animal called): which of
 * its calls (seeded by the moment), a touch higher and faster than its calm
 * calls, at full priority.
 */
export function alarmCall(source: ArkCallSource, listener: ArkListener, atMs: number, tier: ArkSoundTier): ArkPlannedCall | null {
    if (source.callCount <= 0) return null;
    const caps = ARK_SOUND_TIERS[tier];
    const mix = listenerMix(listener, source.x, source.y, source.z, source.ref ?? 4, source.max ?? caps.callDistance);
    if (mix.gain <= 0.01) return null;
    const second = Math.floor(atMs / 1000);
    return {
        animalId: source.id,
        at: atMs,
        call: Math.floor(unit(source.id, "alarm-call", second) * source.callCount),
        rate: 1.04 + unit(source.id, "alarm-rate", second) * 0.04,
        mood: "alarm",
        gain: Math.min(1, mix.gain * 1.25),
        pan: mix.pan,
        distance: mix.distance
    };
}

export type ArkBedWanted = {id: string; url: string; gain: number; pan?: number};

/** The beds to keep sounding: the loudest `cap` (ties by id), the rest faded out. */
export function bedsToPlay<T extends ArkBedWanted>(beds: T[], cap: number): T[] {
    return beds
        .filter((b) => b.gain > 0.01 && typeof b.url === "string" && b.url.length > 0)
        .sort((a, b) => b.gain - a.gain || (a.id < b.id ? -1 : 1))
        .slice(0, Math.max(0, cap));
}

/** What a context call needs of the bank: its calls and grains ([start, duration] s) and its rhythm's gap between calls (s). */
export type ArkCallBank = {calls: ReadonlyArray<readonly [number, number]>; grains: ReadonlyArray<readonly [number, number]>; ioi?: number | null};

/**
 * Lane CALLS: the calls of a context call (`ark-call-context.ts`), from the caller's own bank only. The banks are
 * untyped (the best passages of its recordings), so each type plays the nearest of its own calls by shape:
 * - alarm, a raptor in the air: its shortest call, once, a touch high (the thin "seet": Marler 1955);
 * - alarm, a threat on the ground: a bout from its shorter calls, more of them and faster the more pressing
 *   (Manser 2001; Templeton et al. 2005): 1–3 calls;
 * - warning: one of its longer calls (a growl, a hiss is drawn out), at the low end of its playback (hostile calls
 *   are low and harsh: Morton 1977), twice when the threat is close;
 * - territorial: its longest call (the roar, the howl, the whole song), once, loud;
 * - courtship: one or two of its calls;
 * - contact: a short grain of its calls (contact calls are soft and short: Kondo & Watanabe 2009), else its
 *   shortest call, quieter.
 * Never another species' call, never synthesised: a bank with no calls gives nothing.
 */
export function contextBout(source: Pick<ArkCallSource, "id" | "x" | "y" | "z" | "ref" | "max">, call: ArkContextCall, bank: ArkCallBank, listener: ArkListener, atMs: number, tier: ArkSoundTier): ArkPlannedCall[] {
    if (!bank.calls.length) return [];
    const caps = ARK_SOUND_TIERS[tier];
    const mix = listenerMix(listener, source.x, source.y, source.z, source.ref ?? 4, source.max ?? caps.callDistance);
    if (mix.gain <= 0.01) return [];
    const second = Math.floor(atMs / 1000);
    const seed = (k: string) => unit(source.id, `${call.type}-${k}`, second);
    const order = bank.calls.map((span, i) => ({i, d: span[1]})).sort((a, b) => a.d - b.d || a.i - b.i);
    const shorter = order.slice(0, Math.max(1, Math.ceil(order.length / 2)));
    const longer = order.slice(Math.floor(order.length / 2));
    const pick = (list: typeof order, k: string) => list[Math.min(list.length - 1, Math.floor(seed(k) * list.length))].i;
    const u = Math.min(Math.max(call.urgency, 0), 1);
    let calls: number[];
    let rate = 1 + (seed("rate") * 2 - 1) * 0.02;
    let loud = 1;
    let grain = false;
    switch (call.type) {
        case "alarm":
            loud = 1.25;
            if (call.aerial) {
                calls = [order[0].i];
                rate = 1.035;
            } else {
                calls = Array.from({length: 1 + Math.round(2 * u)}, (_, k) => pick(shorter, `call${k}`));
                rate = 1.02 + 0.015 * u;
            }
            break;
        case "warning":
            calls = Array.from({length: u > 0.5 ? 2 : 1}, (_, k) => pick(longer, `call${k}`));
            rate = 0.965;
            loud = 1.1;
            break;
        case "territorial":
            calls = [order[order.length - 1].i];
            loud = 1.15;
            break;
        case "courtship":
            calls = Array.from({length: seed("two") > 0.5 ? 2 : 1}, (_, k) => pick(order, `call${k}`));
            break;
        case "contact":
        default:
            loud = 0.7;
            if (bank.grains.length) {
                grain = true;
                calls = [Math.min(bank.grains.length - 1, Math.floor(seed("grain") * bank.grains.length))];
            } else calls = [order[0].i];
            break;
    }
    // (A call with a limit, a mating act's: the bout ends inside it; the first call, if too long, its shortest; none if none fits.)
    if (call.within !== undefined) {
        if (!grain && calls.length && bank.calls[calls[0]][1] / rate > call.within) calls = [order[0].i];
        let left = call.within;
        let kept = 0;
        for (const index of calls) {
            const span = grain ? bank.grains[index] : bank.calls[index];
            if (span[1] / rate > left) break;
            kept++;
            left -= (span[1] / rate + Math.max(bank.ioi ?? 0.3, 0.12)) * (1.15 - 0.5 * u);
        }
        calls = calls.slice(0, kept);
    }
    const out: ArkPlannedCall[] = [];
    let at = atMs;
    for (const index of calls) {
        const span = grain ? bank.grains[index] : bank.calls[index];
        out.push({animalId: source.id, at: Math.round(at), call: index, rate, mood: call.type === "alarm" ? "alarm" : call.type === "courtship" ? "courting" : "awake", gain: Math.min(1, mix.gain * loud), pan: mix.pan, distance: mix.distance, type: call.type, ...(grain ? {grain: true} : {})});
        // The next of a bout after this one ends and its rhythm's gap, closer together the more pressing.
        at += (span[1] / rate + Math.max(bank.ioi ?? 0.3, 0.12)) * 1000 * (1.15 - 0.5 * u);
    }
    return out;
}
