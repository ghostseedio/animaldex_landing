/**
 * Animal Bond live: after a wish is taken, tells an Ark page in this browser to play the animal's acknowledgement.
 * The same message `publishIntentAck` sends (`@/ark-scene/intent-ack`, lane bond-live, branch `animal-bond-live`),
 * so the Ark hears it once the two branches are merged. Which intents are walked to is the listener's rule, and it
 * reads its own switch (`ark_intent_autopilot`). TODO(bond-live): call `publishIntentAck` here after the merge.
 */

export const ASK_ACK_STORAGE_KEY = "ark.intentAck.v1";
export const ASK_ACK_CHANNEL = "ark-intent-ack";
export const ASK_ACK_EVENT = "ark:intent-ack";
const KEEP_MS = 10 * 60_000;
const KEEP_MAX = 8;

export type AskIntentAck = {animalId: string; intent: string; at: number};

export type AskAckTarget = {read: () => string | null; write: (value: string) => void; post: (ack: AskIntentAck) => void};

function browserTarget(): AskAckTarget | null {
    if (typeof window === "undefined") return null;
    return {
        read: () => window.localStorage.getItem(ASK_ACK_STORAGE_KEY),
        write: (value) => window.localStorage.setItem(ASK_ACK_STORAGE_KEY, value),
        post: (ack) => {
            if (typeof BroadcastChannel !== "undefined") {
                const channel = new BroadcastChannel(ASK_ACK_CHANNEL);
                channel.postMessage(ack);
                channel.close();
            }
            window.dispatchEvent(new CustomEvent(ASK_ACK_EVENT, {detail: ack}));
        }
    };
}

/** Writes nothing outside this browser, and never throws: the wish is already taken. */
export function publishAskIntentAck(animalId: string | null | undefined, intent: string, at: number, target: AskAckTarget | null = browserTarget()): void {
    if (!animalId || !target) return;
    const ack: AskIntentAck = {animalId: animalId.toLowerCase(), intent, at};
    let kept: AskIntentAck[] = [];
    try {
        const list: unknown = JSON.parse(target.read() ?? "[]");
        if (Array.isArray(list)) kept = (list as AskIntentAck[]).filter((old) => typeof old?.at === "number" && at - old.at <= KEEP_MS);
    } catch {
        kept = [];
    }
    try {
        target.write(JSON.stringify([...kept, ack].slice(-KEEP_MAX)));
    } catch {
        // Storage full or blocked: an open tab still hears it.
    }
    try {
        target.post(ack);
    } catch {
        // No channel here: the kept one is read when the Ark opens.
    }
}
