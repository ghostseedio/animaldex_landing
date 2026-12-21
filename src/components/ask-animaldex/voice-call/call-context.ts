/**
 * The call's one AudioContext, made and resumed inside a click (WEB-ARK-VOICE: the Ark's Talk starts voice mode straight away, so
 * the Talk button primes it before the call screen is even loaded). Browsers only let sound start from a gesture, and the call
 * screen mounts a moment after the click. No imports: the Ark page's store loads this, and its first JavaScript is capped.
 */

type AudioContextConstructor = typeof AudioContext;

function audioContextConstructor(): AudioContextConstructor | null {
    if (typeof window === "undefined") return null;
    const w = window as unknown as {AudioContext?: AudioContextConstructor; webkitAudioContext?: AudioContextConstructor};
    return w.AudioContext ?? w.webkitAudioContext ?? null;
}

let primed: AudioContext | null = null;

/**
 * Made and resumed inside the click that opens the call: browsers only let
 * sound start from a gesture, and the call screen mounts a moment after it.
 */
export function primeCallAudio(): AudioContext | null {
    if (primed && primed.state !== "closed") {
        void primed.resume().catch(() => undefined);
        return primed;
    }
    const Context = audioContextConstructor();
    if (!Context) return null;
    try {
        primed = new Context({latencyHint: "interactive"});
        void primed.resume().catch(() => undefined);
    } catch {
        primed = null;
    }
    return primed;
}

/** The context the click made, or a new one. */
export function callAudioContext(): AudioContext | null {
    return primeCallAudio();
}


// MARK: The microphone, asked for at the click

/** The microphone the call asks for (echo cancelled, as `CallMicrophone` holds it). */
export const CALL_MICROPHONE_CONSTRAINTS: MediaStreamConstraints = {audio: {echoCancellation: true, noiseSuppression: true, autoGainControl: true}};
/** A microphone asked for at the click but not taken by a call within this long is let go (ms). */
const WARM_HOLD_MS = 12_000;

let warm: {stream: Promise<MediaStream | null>; release: ReturnType<typeof setTimeout>} | null = null;

/**
 * WEB-ARK-VOICE (latency): the Ark's Talk asks for the microphone inside its click, while the call screen's code is still
 * loading, so the browser's prompt (first time) and the device's start-up are out of the first turn. A call takes it
 * (`takeWarmMicrophone`); one that never comes lets it go. A refusal is remembered as null: the call asks again itself and
 * says why it cannot hear. Never starts anything where the browser has no microphone.
 */
export function warmCallMicrophone(): void {
    if (warm || typeof navigator === "undefined" || typeof navigator.mediaDevices?.getUserMedia !== "function") return;
    const stream = navigator.mediaDevices.getUserMedia(CALL_MICROPHONE_CONSTRAINTS).then((got): MediaStream | null => got, (): MediaStream | null => null);
    const release = setTimeout(() => {
        if (warm?.stream !== stream) return;
        warm = null;
        void stream.then((got) => got?.getTracks().forEach((track) => track.stop()));
    }, WARM_HOLD_MS);
    warm = {stream, release};
}

/** The microphone asked for at the click, if it is there (or on its way) and alive; the call then owns it. */
export async function takeWarmMicrophone(): Promise<MediaStream | null> {
    const held = warm;
    if (!held) return null;
    warm = null;
    clearTimeout(held.release);
    const stream = await held.stream;
    return stream && stream.getAudioTracks().some((track) => track.readyState === "live") ? stream : null;
}
