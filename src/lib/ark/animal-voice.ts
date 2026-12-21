/**
 * What the chat's animal is saying, for anything beside the chat that shows
 * it talking (the Ark panel). The conversation tells; listeners follow:
 *
 * - `talking`: it started or stopped answering (typing, streaming or being heard);
 * - `text`: more of its reply appeared on screen (what the reader sees, word by word);
 * - `spoken`: the voice reached its next word, when the reply is heard aloud (`word`: its index among `text`, the
 *   reply's shown words one space apart; -1 between words);
 * - `said`: the reader sent a message (typed or dictated): the Ark's speech bubbles show it while the chat is hidden;
 * - `voicewait`: the reply being typed is going to be HEARD (the chat's voice is on and its clip is asked for, or about to be):
 *   `on` until the voice plays, fails or is not asked for. The Ark's bubble waits for the voice's first word instead of
 *   starting on the silent clock and restarting when the voice comes (owner 2026-12-21).
 *
 * Each names the animal (its species slug and canonical id) so a listener
 * beside another chat ignores it. In the browser only; nothing is sent anywhere.
 */

export type AnimalVoiceSubject = {slug: string | null; speciesProfileId: string | null};

export type AnimalVoiceEvent =
    | ({kind: "talking"; active: boolean} & AnimalVoiceSubject)
    | ({kind: "text"; chunk: string} & AnimalVoiceSubject)
    | ({kind: "spoken"; word?: number; text?: string} & AnimalVoiceSubject)
    | ({kind: "said"; text: string} & AnimalVoiceSubject)
    | ({kind: "voicewait"; on: boolean} & AnimalVoiceSubject);

type Listener = (event: AnimalVoiceEvent) => void;

const listeners = new Set<Listener>();

export function emitAnimalVoice(event: AnimalVoiceEvent) {
    listeners.forEach((listener) => {
        try {
            listener(event);
        } catch {
            // A listener's trouble is its own.
        }
    });
}

export function onAnimalVoice(listener: Listener): () => void {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

/** Whether an event is about this animal (by slug, or by canonical species id when both have one). */
export function voiceIsAbout(event: AnimalVoiceSubject, subject: AnimalVoiceSubject): boolean {
    if (event.speciesProfileId && subject.speciesProfileId && event.speciesProfileId === subject.speciesProfileId) return true;
    return Boolean(event.slug && subject.slug && event.slug === subject.slug);
}

// MARK: Saying something from outside the chat

type SayListener = (text: string) => boolean;
const sayListeners = new Set<SayListener>();

/**
 * SPEECH-BUBBLES: the Ark's collapsed chat bar sends a message to the chat it hid (the chat is still mounted, only out
 * of sight). True once a chat took it.
 */
export function requestAnimalSay(text: string): boolean {
    for (const listener of sayListeners) {
        try {
            if (listener(text)) return true;
        } catch {
            // The next one, then.
        }
    }
    return false;
}

export function onAnimalSayRequest(listener: SayListener): () => void {
    sayListeners.add(listener);
    return () => {
        sayListeners.delete(listener);
    };
}

// MARK: Voice mode from outside the chat (WEB-ARK-VOICE, owner 2026-12-21)

/**
 * The Ark's Talk starts VOICE MODE (the call screen: hands-free, the animal's own voice) straight away, and the waveform on the
 * hidden chat's bar starts it again. The call lives inside the chat's conversation (its `send`, its thread, its gates), so, as
 * with `requestAnimalSay`, the chat's call button listens and the outside asks.
 *
 * - `armAnimalCall`: Talk was pressed. The chat is not drawn yet (nor its call button's model fetched), so the ask is held for
 *   `ARM_HOLD_MS`; the first call button that registers in that time takes it and opens. Never reopens by itself later.
 * - `requestAnimalCall`: open it now (the bar's waveform). True once a call button took it.
 * - `animalCallOffered` / `onAnimalCallOffered`: a chat that can hold a call is mounted (the bar shows its waveform only then).
 */

type CallListener = () => boolean;
const callListeners = new Set<CallListener>();
const offeredListeners = new Set<() => void>();
const ARM_HOLD_MS = 15_000;
let armedAt = 0;

function emitOffered() {
    offeredListeners.forEach((listener) => listener());
}

export function armAnimalCall(now: number = Date.now()) {
    armedAt = now;
}

export function disarmAnimalCall() {
    armedAt = 0;
}

/** Talk was pressed within the hold and no call has taken it yet. */
export function animalCallArmed(now: number = Date.now()): boolean {
    return armedAt > 0 && now - armedAt <= ARM_HOLD_MS;
}

export function requestAnimalCall(): boolean {
    for (const listener of callListeners) {
        try {
            if (listener()) return true;
        } catch {
            // The next one, then.
        }
    }
    return false;
}

/** The chat's call button: it opens the call when asked (`true`: it did). An ask held from Talk is taken at once. */
export function onAnimalCallRequest(listener: CallListener): () => void {
    callListeners.add(listener);
    emitOffered();
    if (animalCallArmed()) {
        disarmAnimalCall();
        // (After the chat has registered everything it needs: a task later.)
        setTimeout(() => {
            if (callListeners.has(listener)) listener();
        }, 0);
    }
    return () => {
        callListeners.delete(listener);
        emitOffered();
    };
}

export function animalCallOffered(): boolean {
    return callListeners.size > 0;
}

export function onAnimalCallOffered(listener: () => void): () => void {
    offeredListeners.add(listener);
    return () => {
        offeredListeners.delete(listener);
    };
}

// MARK: Typing instead

type TypeListener = (note: string | null) => boolean;
const typeListeners = new Set<TypeListener>();

/** "Type instead" on the call: whatever draws the chat's line (the hidden chat's bar, the open chat's composer) takes the cursor. */
export function requestAnimalType(note: string | null = null): boolean {
    for (const listener of typeListeners) {
        try {
            if (listener(note)) return true;
        } catch {
            // The next one, then.
        }
    }
    return false;
}

export function onAnimalTypeRequest(listener: TypeListener): () => void {
    typeListeners.add(listener);
    return () => {
        typeListeners.delete(listener);
    };
}
