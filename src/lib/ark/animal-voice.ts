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
